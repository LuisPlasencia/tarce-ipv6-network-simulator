const STORAGE_KEY = 'tarce.helpMode';

// Browser storage can be unavailable (private mode, blocked cookies): the preference then lasts for the page only
export function readHelpPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'on';
  } catch (error) {
    return false;
  }
}

export function writeHelpPreference(isEnabled) {
  try {
    window.localStorage.setItem(STORAGE_KEY, isEnabled ? 'on' : 'off');
  } catch (error) {
    // Nothing to do: the toggle still works until the page is closed
  }
}
