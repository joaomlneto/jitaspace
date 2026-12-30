/**
 * The browser's own notifications, for something the user is waiting for while
 * the page is behind the game. They work only while the page is open.
 */

export type NotificationAccess = NotificationPermission | "unsupported";

export const notificationAccess = (): NotificationAccess =>
  "Notification" in globalThis ? Notification.permission : "unsupported";

/** Must run from a click: browsers ignore the question otherwise. */
export const askForNotifications = async (): Promise<NotificationAccess> =>
  "Notification" in globalThis
    ? Notification.requestPermission()
    : "unsupported";

/** Does nothing unless the user allowed it. */
export function notifyInBrowser(title: string, body: string): void {
  if (notificationAccess() !== "granted") return;
  try {
    const notification = new Notification(title, {
      body,
      icon: "/android-chrome-144x144.png",
    });
    notification.onclick = () => globalThis.focus();
  } catch {
    // Chrome on Android has the API but allows it only in a service worker.
  }
}
