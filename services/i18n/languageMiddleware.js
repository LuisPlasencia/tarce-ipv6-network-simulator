var languageSettings = require('./languageSettings');

// Exposes the visitor's language to routes (req.language, req.tr) and views (language, tr)
function languageMiddleware(req, res, next) {
  var language = languageSettings.getRequestLanguage(req);
  var translate = languageSettings.createTranslator(language);
  req.language = language;
  req.tr = translate;
  res.locals.language = language;
  res.locals.tr = translate;
  next();
}

module.exports = languageMiddleware;
