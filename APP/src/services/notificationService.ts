// 推送通知服务 - 使用 expo-notifications
// 支持本地通知和服务器推送（通过 Expo Push）

import * as Notifications from 'expo-notifications';
import { isRunningInExpoGo } from 'expo';
import { Platform, NativeModules } from 'react-native';
import axios from 'axios';
import { API_BASE_URL } from './config';
import { getToken } from './auth';
import { notificationColors } from '../theme/domain';
import { ALERT_ACTION_CATEGORY_ID, MUTE_TODAY_ACTION_ID, isAlertNotification } from '../utils/alertMuteWindow';
import { isAlertMutedToday, muteAlertsToday } from './alertMute';

// 立即打印模块加载信息

// 配置通知处理行为
Notifications.setNotificationHandler({
  // App 在前台收到远程推送时也走这里：静音期内对告警返回全 false，
  // 提醒类（浇水等）不受影响。
  handleNotification: async (notification) => {
    const data = notification.request.content.data as { type?: string } | null;
    if (isAlertNotification(data) && await isAlertMutedToday()) {
      return {
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }
    return {
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

export interface NotificationData {
  type: string;
  reminder_id?: number;
  plant_id?: number;
  [key: string]: any;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  data: NotificationData;
  timestamp: number;
  read: boolean;
}

// 检查是否为真实设备（不依赖 expo-device）
const isRealDevice = (): boolean => {
  // 在 iOS 模拟器上，Platform.OS === 'ios' 但没有 UIKit 效果
  // 我们简单地假设大多数情况下不是模拟器，或者让 expo-notifications 自己处理
  return Platform.OS !== 'web';
};

// Expo Go 从 SDK 53 起不再支持 Android 远程推送：在 Expo Go 里调用
// getExpoPushTokenAsync 会直接报错并打印 "removed from Expo Go" 警告。
// 这里提前拦截，保留本地通知（浇水提醒）能力，并给出可操作的提示。
const canUseRemotePush = (): boolean => {
  if (Platform.OS === 'web') return false;
  if (isRunningInExpoGo()) return false;
  return true;
};

// 两种「这台设备上永远拿不到 token」的情况，重试不会成功：记一次提示后彻底关掉远程推送。
// 1) iOS 免费个人团队（Personal Team）签出来的包没有 aps-environment 授权，
//    getExpoPushTokenAsync 抛「未找到应用程序的“aps-environment”的授权字符串」；
// 2) Android 工程没有 FCM 配置（android/app/google-services.json），
//    expo-notifications 抛 "Unable to get Firebase Messaging instance ... googleServicesFile"。
// 免得每次回到前台都刷一条 ERROR。App 在前台时 WebSocket 推送照常弹窗。
const isMissingPushEntitlement = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return /aps-environment|Push Notifications capability|Unable to get Firebase Messaging instance|googleServicesFile/i.test(message);
};

// 缺凭证时按平台给出可操作的那一句，而不是笼统报错。
const missingPushCredentialHint = (): string =>
  Platform.OS === 'android'
    ? '[NotificationService] 当前安装包没有 FCM 配置（android/app/google-services.json），' +
      '远程推送已关闭；App 打开时仍会通过 WebSocket 实时弹窗。'
    : '[NotificationService] 当前安装包没有推送授权（免费个人团队不支持 Push Notifications），' +
      '远程推送已关闭；App 打开时仍会通过 WebSocket 实时弹窗。';

class NotificationService {
  private listeners: ((notification: NotificationItem) => void)[] = [];
  private notificationHistory: NotificationItem[] = [];
  private initialization: Promise<boolean> | null = null;
  private expoPushToken: string | null = null;
  // 当前签名不含推送授权时置位，避免重复请求与重复报错（仅本次运行有效，换包会重试）
  private remotePushDisabled = false;

  // 初始化
  init = (): Promise<boolean> => this.initialization ??= this.initialize().then(ready => {
    if (!ready) this.initialization = null;
    return ready;
  });

  private initialize = async (): Promise<boolean> => {

    try {
      if (!isRealDevice()) {
        return true;
      }

      // 设置渠道（Android 必需）
      // 注意：Expo Go 58 的 Android 通知渠道原生实现有已知 bug（expo/expo#53907），
      // setNotificationChannelAsync 会抛 NullPointerException，Expo Go 中直接跳过。
      if (Platform.OS === 'android' && !isRunningInExpoGo()) {
        try {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'default',
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: notificationColors.light,
          });

          await Notifications.setNotificationChannelAsync('reminders', {
            name: '浇水提醒',
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: notificationColors.light,
          });
        } catch (error) {
          console.warn('[NotificationService] 创建通知渠道失败，通知可能无法正常弹出:', error);
        }
      }

      // 注册「今日不再提醒」按钮（分类）。Web 没有通知分类，跳过；
      // 注册失败只影响按钮显示，不能让整个初始化失败。
      if (Platform.OS !== 'web') {
        try {
          await Notifications.setNotificationCategoryAsync(ALERT_ACTION_CATEGORY_ID, [
            {
              identifier: MUTE_TODAY_ACTION_ID,
              buttonTitle: '今日不再提醒',
              options: { opensAppToForeground: true },
            },
          ]);
        } catch (error) {
          console.warn('[NotificationService] 注册通知操作失败:', error);
        }
      }

      // 请求通知权限
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        return false;
      }

      // 设置收到通知的处理
      this.setupNotificationHandlers();

      return true;
    } catch (error) {
      console.error('[NotificationService] 初始化失败:', error);
      return false;
    }
  };

  syncPushRegistration = async (remove = false): Promise<void> => {
    if (!canUseRemotePush() || this.remotePushDisabled) return;
    try {
      const authToken = await getToken();
      if (!authToken) return;
      if (!remove) {
        await this.init();
        const { status } = await Notifications.getPermissionsAsync();
        remove = status !== 'granted';
      }
      const token = await this.getPushToken();
      if (!token || authToken !== await getToken()) return;
      await axios.post(
        `${API_BASE_URL}/api/users/push-token`,
        { expo_push_token: token, remove },
        { headers: { Authorization: `Bearer ${authToken}` }, timeout: 5000 },
      );
    } catch (error: unknown) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) {
        console.warn('[NotificationService] 无法同步推送注册');
      }
    }
  };

  // 设置通知处理器
  private setupNotificationHandlers = () => {
    // 收到通知时触发
    const receivedSubscription = Notifications.addNotificationReceivedListener(notification => {

      const item: NotificationItem = {
        id: notification.request.identifier,
        title: notification.request.content.title || '',
        body: notification.request.content.body || '',
        data: notification.request.content.data as NotificationData,
        timestamp: Date.now(),
        read: false,
      };

      this.notificationHistory.unshift(item);
      this.listeners.forEach(listener => listener(item));
    });

    // 点击通知时触发
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
      // 「今日不再提醒」按钮：本机记下静音窗口，并尽力同步给后端。
      if (response.actionIdentifier === MUTE_TODAY_ACTION_ID) {
        void muteAlertsToday();
      }
      // 可以在这里处理导航逻辑
    });

    // 冷启动：从锁屏按钮直接打开 App 时，响应早于监听器注册就已到达，
    // 由原生层缓存（iOS lastResponse / Android lastNotificationResponseBundle），
    // 这里主动取一次并消费掉，否则这次点击会丢失静音。
    void (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        // 只认「今日不再提醒」；普通点开通知的动作是
        // expo.modules.notifications.actions.DEFAULT，绝不能静音。
        if (last && last.actionIdentifier === MUTE_TODAY_ACTION_ID) {
          await muteAlertsToday();
          // 处理完必须清除，否则下次启动会重复处理同一次点击。
          await Notifications.clearLastNotificationResponseAsync();
        }
      } catch (error) {
        console.warn('[NotificationService] 读取上次通知操作失败:', error);
      }
    })();
  };

  // 获取 Expo Push Token（需要发送到后端）
  getPushToken = async (): Promise<string | null> => {
    if (!canUseRemotePush() || this.remotePushDisabled) {
      return null;
    }
    if (!this.expoPushToken) {
      try {
        const tokenData = await Notifications.getExpoPushTokenAsync({
          projectId: '8dbd1b78-ab76-426f-86c6-351620ef8769',
        });
        this.expoPushToken = tokenData.data;
      } catch (error) {
        if (isMissingPushEntitlement(error)) {
          this.remotePushDisabled = true;
          console.warn(missingPushCredentialHint());
        } else {
          console.error('[NotificationService] 获取 Push Token 失败:', error);
        }
        return null;
      }
    }
    return this.expoPushToken;
  };

  // 远程推送是否可用（供设置/通知页展示真实状态）
  isRemotePushAvailable = (): boolean => canUseRemotePush() && !this.remotePushDisabled;

  // 添加监听器
  addNotificationReceivedListener = (callback: (notification: NotificationItem) => void) => {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  };

  // 发送本地通知
  triggerNotification = async (title: string, body: string, data: NotificationData) => {
    try {
      // Web 端没有本地通知实现，只记录历史并通知监听者，避免抛 UnavailabilityError。
      // 静音期内的告警不再排程（历史记录仍然写入，通知页还能看到）。
      const alert = isAlertNotification(data);
      const muted = alert && await isAlertMutedToday();
      if (Platform.OS !== 'web' && !muted) {
        const useAndroidChannel = Platform.OS === 'android' && !isRunningInExpoGo();
        if (useAndroidChannel) await this.init();
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data,
            sound: true,
            // 只有告警通知挂操作分类，提醒类保持原有形状。
            ...(alert ? { categoryIdentifier: ALERT_ACTION_CATEGORY_ID } : {}),
          },
          trigger: useAndroidChannel ? { channelId: 'default' } : null, // 立即发送
        });
      }

      // 同时添加到历史记录
      const notification: NotificationItem = {
        id: Date.now().toString(),
        title,
        body,
        data,
        timestamp: Date.now(),
        read: false,
      };

      this.notificationHistory.unshift(notification);
      this.listeners.forEach(listener => listener(notification));
    } catch (error) {
      console.error('[NotificationService] 发送通知失败:', error);
    }
  };

  // 获取通知历史
  getHistory = (): NotificationItem[] => {
    return this.notificationHistory;
  };

  // 标记已读
  markAsRead = (id: string) => {
    const notification = this.notificationHistory.find(n => n.id === id);
    if (notification) {
      notification.read = true;
    }
  };

  // 清空历史
  clearHistory = () => {
    this.notificationHistory = [];
  };
}

export const notificationService = new NotificationService();
export default notificationService;
