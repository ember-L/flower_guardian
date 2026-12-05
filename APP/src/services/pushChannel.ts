// 推送通道 - 把后端的 WebSocket 推送落成本地通知
// 登录态变化（登录/退出/回前台）都应调用这里，避免只在启动时连一次。
import { notificationService } from './notificationService';
import { webSocketService } from './websocketService';

export interface PushPayload {
  title?: string;
  body?: string;
  id?: number | string;
  reminder_type?: string;
  device_code?: string;
  [key: string]: any;
}

/** 连接推送通道；已连接时直接返回，重复调用安全。 */
export const startPushChannel = async (): Promise<boolean> => {
  if (webSocketService.isPushConnected()) return true;
  return webSocketService.connectPush({
    onPush: (data: PushPayload) => {
      if (!data || !data.title || !data.body) return;
      void notificationService.triggerNotification(data.title, data.body, {
        type: data.reminder_type || 'push',
        reminder_id: data.id as number | undefined,
        device_code: data.device_code,
      });
    },
  });
};

/** 退出登录时断开，避免下一个账号收到上一个人的通知。 */
export const stopPushChannel = () => {
  webSocketService.disconnectPush();
};
