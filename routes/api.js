var express = require('express');
var createError = require('http-errors');
var createTopologyRepository = require('../services/topologyRepository').createTopologyRepository;
var referenceRepository = require('../services/referenceRepository');
var router = express.Router();

var TOPOLOGY_COLLECTIONS = [
  { routePath: '/topologies', repository: createTopologyRepository('topologies') },
  { routePath: '/ipv6-topologies', repository: createTopologyRepository('ipv6Topologies') }
];

TOPOLOGY_COLLECTIONS.forEach(function(collection) {
  /* GET available topologies (id and display name). */
  router.get(collection.routePath, async function(req, res, next) {
    try {
      res.json(await collection.repository.listTopologySummaries());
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
      res.json(topology);
    } catch (error) {
      next(error);
    }
  });
});

/* GET published reference indicators about mobile network traffic. */
router.get('/reference/mobile-traffic', async function(req, res, next) {
  try {
    res.json(await referenceRepository.loadReference('mobile-traffic'));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
