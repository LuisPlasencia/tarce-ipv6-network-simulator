var fs = require('fs');
var path = require('path');

var TRANSLATIONS_DIRECTORY = path.join(__dirname, '..', '..', 'data', 'translations');
var TRANSLATABLE_KEYS = ['name', 'description', 'label', 'title', 'period', 'note'];
var dictionaryCache = {};

// Dictionaries map the original Spanish text of the bundled data files to the target language
function loadDictionary(language) {
  if (!(language in dictionaryCache)) {
    var dictionaryPath = path.join(TRANSLATIONS_DIRECTORY, language + '.json');
    dictionaryCache[language] = fs.existsSync(dictionaryPath)
      ? JSON.parse(fs.readFileSync(dictionaryPath, 'utf8'))
      : null;
  }
  return dictionaryCache[language];
}

function translateValue(value, dictionary, key) {
  if (Array.isArray(value)) {
    return value.map(function(item) { return translateValue(item, dictionary, key); });
  }
  if (value && typeof value === 'object') {
    var translatedObject = {};
    Object.keys(value).forEach(function(childKey) {
      translatedObject[childKey] = translateValue(value[childKey], dictionary, childKey);
    });
    return translatedObject;
  }
  if (typeof value === 'string' && TRANSLATABLE_KEYS.indexOf(key) >= 0 && Object.prototype.hasOwnProperty.call(dictionary, value)) {
    return dictionary[value];
  }
  return value;
}

// Only bundled sample data is translated; texts without an entry (user data) stay as they are
function localizeData(data, language) {
  var dictionary = loadDictionary(language);
  return dictionary ? translateValue(data, dictionary, null) : data;
}

module.exports = { localizeData: localizeData };
