var express = require('express');
var router = express.Router();

var APPLICATION_NAME = 'TARCE IPv6 Network Simulator';

function pageTitle(sectionName) {
  return sectionName + ' | ' + APPLICATION_NAME;
}

/* GET home page. */
router.get('/', function(req, res, next) {
  res.render('index', { title: APPLICATION_NAME, currentPage: 'home' });
});

/* GET simulate page. */
router.get('/simulate', function(req, res, next) {
  res.render('simulate', { title: pageTitle(req.tr('Internet muerta', 'Dead Internet')), currentPage: 'simulate' });
});

/* GET IPv6 and network slicing lab page. */
router.get('/slicing', function(req, res, next) {
  res.render('slicing', { title: pageTitle(req.tr('Red IPv6 y slicing', 'IPv6 network and slicing')), currentPage: 'slicing' });
});

/* GET PoW blockchain over Chord page. */
router.get('/blockchain', function(req, res, next) {
  res.render('blockchain', { title: pageTitle(req.tr('Blockchain', 'Blockchain')), currentPage: 'blockchain' });
});

/* GET real Internet data page. */
router.get('/data', function(req, res, next) {
  res.render('data', { title: pageTitle(req.tr('Internet real', 'Real Internet')), currentPage: 'data' });
});

/* GET documentation page (project report and concepts guide). */
router.get(['/documentation', '/documentacion'], function(req, res, next) {
  res.render('documentation', { title: pageTitle(req.tr('Documentación', 'Documentation')), currentPage: 'documentation' });
});

/* GET about page. */
router.get('/about', function(req, res, next) {
  res.render('about', { title: pageTitle(req.tr('Acerca de', 'About')), currentPage: 'about' });
});

module.exports = router;
