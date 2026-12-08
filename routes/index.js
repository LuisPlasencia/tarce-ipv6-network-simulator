var express = require('express');
var router = express.Router();

/* GET home page. */
router.get('/', function(req, res, next) {
  res.render('index', { title: 'Trabajo de TARCE', currentPage: 'home' });
});

/* GET simulate page. */
router.get('/simulate', function(req, res, next) {
  res.render('simulate', { title: 'Internet muerta | Trabajo de TARCE', currentPage: 'simulate' });
});

/* GET IPv6 and network slicing lab page. */
router.get('/slicing', function(req, res, next) {
  res.render('slicing', { title: 'Red IPv6 y slicing | Trabajo de TARCE', currentPage: 'slicing' });
});

/* GET real Internet data page. */
router.get('/data', function(req, res, next) {
  res.render('data', { title: 'Internet real | Trabajo de TARCE', currentPage: 'data' });
});

/* GET documentation page (project report and concepts guide). */
router.get('/documentacion', function(req, res, next) {
  res.render('documentation', { title: 'Documentación | Trabajo de TARCE', currentPage: 'documentation' });
});

/* GET about page. */
router.get('/about', function(req, res, next) {
  res.render('about', { title: 'Acerca de | Trabajo de TARCE', currentPage: 'about' });
});

module.exports = router;
