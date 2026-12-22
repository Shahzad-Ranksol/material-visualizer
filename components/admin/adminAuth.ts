// The admin login. The credentials are hard-coded, as asked: this is a static site with no
// backend, so they ship in the page's JavaScript and anyone who reads it can find them. Good
// enough to keep the dashboard out of a customer's way; not a security boundary.

export const ADMIN_USERNAME = 'admin';
export const ADMIN_PASSWORD = 'Visualizer@2026';

const KEY = 'admin-session';

export const checkLogin = (username: string, password: string) =>
  username.trim().toLowerCase() === ADMIN_USERNAME && password === ADMIN_PASSWORD;

/** Signed in for this browser tab (sessionStorage: closing the tab signs out). */
export const isSignedIn = () => {
  try {
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
};

export const signIn = () => sessionStorage.setItem(KEY, String(Date.now()));
export const signOut = () => sessionStorage.removeItem(KEY);
