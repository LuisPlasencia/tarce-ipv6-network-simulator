var createError = require('http-errors');
var express = require('express');
var path = require('path');
var cookieParser = require('cookie-parser');
var logger = require('morgan');
var languageMiddleware = require('./services/i18n/languageMiddleware');

require('./services/environmentFile').loadEnvironmentFile(path.join(__dirname, '.env'));

var indexRouter = require('./routes/index');
var apiRouter = require('./routes/api');
var radarRouter = require('./routes/radar');

var app = express();

// view engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(languageMiddleware);
app.use(express.static(path.join(__dirname, 'public')));
// Front-end libraries are served from node_modules so their versions stay pinned in package.json
app.use('/vendor/cytoscape', express.static(path.join(__dirname, 'node_modules', 'cytoscape', 'dist')));
app.use('/vendor/chart.js', express.static(path.join(__dirname, 'node_modules', 'chart.js', 'dist')));

app.use('/', indexRouter);
app.use('/api/radar', radarRouter);
app.use('/api', apiRouter);

// catch 404 and forward to error handler
app.use(function(req, res, next) {
  next(createError(404));
});

// error handler
app.use(function(err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render('error');
});

module.exports = app;
