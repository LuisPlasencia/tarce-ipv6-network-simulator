var express = require('express');
var createError = require('http-errors');
var createTopologyRepository = require('../services/topologyRepository').createTopologyRepository;
var referenceRepository = require('../services/referenceRepository');
var localizeData = require('../services/i18n/dataLocalizer').localizeData;
var router = express.Router();

var TOPOLOGY_COLLECTIONS = [
  { routePath: '/topologies', repository: createTopologyRepository('topologies') },
  { routePath: '/ipv6-topologies', repository: createTopologyRepository('ipv6Topologies') },
  { routePath: '/blockchain-topologies', repository: createTopologyRepository('blockchainTopologies') }
];

TOPOLOGY_COLLECTIONS.forEach(function(collection) {
  /* GET available topologies (id and display name). */
  router.get(collection.routePath, async function(req, res, next) {
    try {
      res.json(localizeData(await collection.repository.listTopologySummaries(), req.language));
    } catch (error) {
      next(error);
    }
  });

  /* GET one topology by name. */
  router.get(collection.routePath + '/:topologyName', async function(req, res, next) {
    try {
      var topology = await collection.repository.loadTopology(req.params.topologyName);
      if (!topology) {
        return next(createError(404, 'Topology not found'));
      }
      res.json(localizeData(topology, req.language));
    } catch (error) {
      next(error);
    }
  });
});

/* GET published reference indicators about mobile network traffic. */
router.get('/reference/mobile-traffic', async function(req, res, next) {
  try {
    res.json(localizeData(await referenceRepository.loadReference('mobile-traffic'), req.language));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
