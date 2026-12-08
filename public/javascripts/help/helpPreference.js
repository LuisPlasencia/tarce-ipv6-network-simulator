// Help starts on for new visitors; only an explicit choice of the user is stored. The key changed when the
// default became "on", because the old key also stored the automatic "off" of every earlier visit
const STORAGE_KEY = 'tarce.showHelp';
const DEFAULT_IS_ENABLED = true;

// Browser storage can be unavailable (private mode, blocked cookies): the preference then lasts for the page only
export function readHelpPreference() {
  try {
    const storedValue = window.localStorage.getItem(STORAGE_KEY);
    return storedValue === null ? DEFAULT_IS_ENABLED : storedValue === 'on';
  } catch (error) {
    return DEFAULT_IS_ENABLED;
  }
}

export function writeHelpPreference(isEnabled) {
  try {
    window.localStorage.setItem(STORAGE_KEY, isEnabled ? 'on' : 'off');
  } catch (error) {
    // Nothing to do: the toggle still works until the page is closed
  }
}
