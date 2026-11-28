export const AUTH_KEY = 'gbl-trainer:auth:v1';
export function createAuth(getStorage = () => window.sessionStorage) {
  let loggedIn = false, warning = '';
  try { loggedIn = getStorage().getItem(AUTH_KEY) === '1'; }
  catch { warning = 'ログイン状態を保存できません。このページ内でのみ利用できます。'; }
  return {
    get loggedIn() { return loggedIn; },
    get warning() { return warning; },
    login(password) {
      if (password !== 'PIKACHU') return false;
      loggedIn = true;
      try { getStorage().setItem(AUTH_KEY, '1'); }
      catch { warning = 'ログイン状態を保存できません。このページ内でのみ利用できます。'; }
      return true;
    },
    logout() {
      loggedIn = false;
      try { getStorage().removeItem(AUTH_KEY); }
      catch {
        try { getStorage().setItem(AUTH_KEY, '0'); } catch { /* Memory state is already cleared. */ }
        warning = '保存状態を削除できませんでした。利用後はタブを閉じてください。';
      }
    }
  };
}
