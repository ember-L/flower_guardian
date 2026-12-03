// 提醒本地通知服务
// 当服务器推送不可用时，使用本地通知作为替代方案
import * as Notifications from 'expo-notifications';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { SmartReminder } from './reminderService';
import { palette } from '../theme/tokens';

// Web 端没有本地通知的原生实现（expo-notifications 在 web 上只支持很少一部分 API，
// 调用 cancelAllScheduledNotificationsAsync 等会抛 UnavailabilityError）
const SUPPORTS_LOCAL_NOTIFICATIONS = Platform.OS !== 'web';

// 通知类型映射
const TYPE_NAMES: Record<string, string> = {
  water: '浇水',
  fertilize: '施肥',
  prune: '修剪',
};

class ReminderNotificationService {
  private scheduledIds: Map<number, string> = new Map(); // reminder_id -> notification_id

  // 初始化服务
  init = async () => {
    if (!SUPPORTS_LOCAL_NOTIFICATIONS) {
      console.log('[ReminderNotification] Web 端不支持本地通知，已跳过初始化');
      return;
    }

    // 设置通知渠道（Android）
    // Expo Go 58 的 Android 通知渠道原生实现存在已知 bug（expo/expo#53907）：
    // setNotificationChannelAsync / getNotificationChannelAsync 会抛
    // NullPointerException（getClass() on null）。因此 Expo Go 中跳过，渠道只在开发构建里创建。
    if (Platform.OS === 'android' && !isRunningInExpoGo()) {
      try {
        await Notifications.setNotificationChannelAsync('reminders', {
          name: '植物养护提醒',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: palette.brandPink,
        });
      } catch (error) {
        console.warn('[ReminderNotification] 创建通知渠道失败，提醒可能无法按时弹出:', error);
      }
    }

    // 清除所有已调度的通知（启动时清理）
    await this.cancelAllNotifications();
  };

  // 调度提醒通知
  scheduleReminder = async (reminder: SmartReminder): Promise<boolean> => {
    if (!SUPPORTS_LOCAL_NOTIFICATIONS) {
      return false;
    }
    if (!reminder.enabled || !reminder.next_due) {
      return false;
    }

    try {
      // 取消之前的通知
      await this.cancelReminder(reminder.id);

      // 计算触发时间
      const triggerDate = new Date(reminder.next_due);

      // 如果已过期或即将过期，立即通知
      const now = new Date();
      let actualTriggerDate = triggerDate;

      if (triggerDate <= now) {
        // 已到期，延迟 5 秒后通知
        actualTriggerDate = new Date(now.getTime() + 5000);
      } else {
        // 提前 30 分钟通知
        actualTriggerDate = new Date(triggerDate.getTime() - 30 * 60 * 1000);
      }

      const typeName = TYPE_NAMES[reminder.type] || '养护';
      const plantName = reminder.plant_name || '植物';
      const title = '🌱 养护提醒';
      const body = `您的"${plantName}"需要${typeName}啦！`;

      // 调度通知
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: {
            type: 'reminder',
            reminder_id: reminder.id,
            reminder_type: reminder.type,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: actualTriggerDate,
        },
      });

      this.scheduledIds.set(reminder.id, notificationId);
      return true;
    } catch (error) {
      console.error('[ReminderNotification] 调度通知失败:', error);
      return false;
    }
  };

  // 取消单个提醒的通知
  cancelReminder = async (reminderId: number): Promise<void> => {
    if (!SUPPORTS_LOCAL_NOTIFICATIONS) {
      this.scheduledIds.delete(reminderId);
      return;
    }
    const notificationId = this.scheduledIds.get(reminderId);
    if (notificationId) {
      try {
        await Notifications.cancelScheduledNotificationAsync(notificationId);
        this.scheduledIds.delete(reminderId);
      } catch (error) {
        console.error(`[ReminderNotification] 取消通知失败: ${reminderId}`, error);
      }
    }
  };

  // 取消所有通知
  cancelAllNotifications = async (): Promise<void> => {
    if (!SUPPORTS_LOCAL_NOTIFICATIONS) {
      this.scheduledIds.clear();
      return;
    }
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      this.scheduledIds.clear();
    } catch (error) {
      console.error('[ReminderNotification] 取消所有通知失败:', error);
    }
  };

  // 批量调度提醒
  scheduleAllReminders = async (reminders: SmartReminder[]): Promise<void> => {

    // 先取消所有旧的通知
    await this.cancelAllNotifications();

    // 调度所有启用的提醒
    for (const reminder of reminders) {
      if (reminder.enabled) {
        await this.scheduleReminder(reminder);
      }
    }

  };

  // 测试通知
  testNotification = async (): Promise<void> => {
    if (!SUPPORTS_LOCAL_NOTIFICATIONS) {
      console.log('[ReminderNotification] Web 端不支持本地通知，无法发送测试通知');
      return;
    }
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '🧪 测试通知',
          body: '这是一条测试通知，推送功能正常！',
          data: { type: 'test' },
        },
        trigger: null, // 立即发送
      });
    } catch (error) {
      console.error('[ReminderNotification] 测试通知失败:', error);
    }
  };
}

export const reminderNotificationService = new ReminderNotificationService();
export default reminderNotificationService;
