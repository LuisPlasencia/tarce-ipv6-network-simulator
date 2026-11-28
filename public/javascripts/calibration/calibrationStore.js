const STORAGE_KEY = 'tarce.calibrationProfile';
const CALIBRATION_QUERY_PARAMETER = 'calibracion';

// Browser storage can be unavailable (private mode, blocked storage), so every access is guarded
function saveProfile(storageKey, calibrationProfile) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(calibrationProfile));
    return true;
  } catch (error) {
    console.warn('Calibration profile could not be stored', error);
    return false;
  }
}

function loadProfile(storageKey) {
  try {
    const storedValue = localStorage.getItem(storageKey);
    return storedValue ? JSON.parse(storedValue) : null;
  } catch (error) {
    console.warn('Calibration profile could not be read', error);
    return null;
  }
}

// Returns the stored profile only when the page was opened from the calibration button, and cleans the URL
function takeRequestedProfile(storageKey) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(CALIBRATION_QUERY_PARAMETER)) {
    return null;
  }
  url.searchParams.delete(CALIBRATION_QUERY_PARAMETER);
  window.history.replaceState(null, '', url.pathname + url.search);
  return loadProfile(storageKey);
}

export function createCalibrationStore(storageKey, pagePath) {
  return {
    save: (calibrationProfile) => saveProfile(storageKey, calibrationProfile),
    buildCalibratedPageUrl: () => `${pagePath}?${CALIBRATION_QUERY_PARAMETER}=1`,
    takeRequested: () => takeRequestedProfile(storageKey)
  };
}

const deadInternetCalibrationStore = createCalibrationStore(STORAGE_KEY, '/simulate');

export function saveCalibrationProfile(calibrationProfile) {
  return deadInternetCalibrationStore.save(calibrationProfile);
}

export function buildCalibratedSimulatorUrl() {
  return deadInternetCalibrationStore.buildCalibratedPageUrl();
}

export function takeRequestedCalibrationProfile() {
  return deadInternetCalibrationStore.takeRequested();
}
