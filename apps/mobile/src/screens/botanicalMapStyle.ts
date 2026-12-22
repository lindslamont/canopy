// OpenFreeMap serves the OpenMapTiles schema. Keep the source URL unversioned
// so MapLibre can pick up the current tile set and provider attribution.
const source = 'openmaptiles';
const name = ['coalesce', ['get', 'name:en'], ['get', 'name']];
const regular = ['Noto Sans Regular'];
const bold = ['Noto Sans Bold'];

const streets = [
  {
    id: 'service',
    classes: ['service', 'track'],
    min: 15,
    width: 2,
    color: '#fbfcf5',
  },
  {
    id: 'local',
    classes: ['minor', 'unclassified', 'residential', 'living_street'],
    min: 12,
    width: 4.6,
    color: '#fffffc',
  },
  {
    id: 'collector',
    classes: ['tertiary', 'secondary'],
    min: 9,
    width: 6.3,
    color: '#fffef6',
  },
  {
    id: 'arterial',
    classes: ['primary', 'trunk'],
    min: 5,
    width: 8,
    color: '#fff9cf',
  },
  { id: 'motorway', classes: ['motorway'], min: 4, width: 9, color: '#f7d6bc' },
];

function roads(casing: boolean) {
  return streets.map(({ id, classes, min, width, color }) => ({
    id: id + (casing ? '-edge' : '-road'),
    type: 'line',
    source,
    'source-layer': 'transportation',
    minzoom: min,
    filter: ['all', ['in', 'class', ...classes], ['!=', 'brunnel', 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': casing ? '#b7c8a7' : color,
      'line-width': [
        'interpolate',
        ['exponential', 1.5],
        ['zoom'],
        5,
        casing ? 1 : 0.6,
        11,
        width * 0.26 + (casing ? 0.6 : 0),
        14,
        width + (casing ? 1 : 0),
        18,
        width * 6 + (casing ? 2 : 0),
      ],
    },
  }));
}

function place(
  id: string,
  classes: string[],
  min: number,
  max: number,
  size: number
) {
  return {
    id,
    source,
    type: 'symbol',
    'source-layer': 'place',
    minzoom: min,
    maxzoom: max,
    filter: ['in', 'class', ...classes],
    layout: {
      'text-field': name,
      'text-font': bold,
      'text-size': size,
      'text-max-width': 10,
      'text-padding': 6,
    },
    paint: {
      'text-color': '#3b5633',
      'text-halo-color': '#f5fae9',
      'text-halo-width': 1.5,
    },
  };
}

export const botanicalMapStyle = {
  version: 8,
  name: 'Canopy Botanical',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    [source]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
  },
  layers: [
    {
      id: 'ground',
      type: 'background',
      paint: { 'background-color': '#e7efdb' },
    },
    {
      id: 'districts',
      type: 'fill',
      source,
      'source-layer': 'landuse',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['residential', 'commercial', 'retail'],
          '#d9e8cd',
          ['industrial', 'railway'],
          '#e2e7d6',
          ['cemetery', 'recreation_ground', 'grass'],
          '#bddba9',
          '#e3edd6',
        ],
      },
    },
    {
      id: 'vegetation',
      type: 'fill',
      source,
      'source-layer': 'landcover',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['wood', 'forest'],
          '#aacd98',
          ['grass', 'scrub'],
          '#c3dfae',
          ['sand', 'bare_rock'],
          '#efe8cd',
          '#d3e6bf',
        ],
      },
    },
    {
      id: 'parks',
      type: 'fill',
      source,
      'source-layer': 'park',
      paint: { 'fill-color': '#add594', 'fill-opacity': 0.78 },
    },
    {
      id: 'water',
      type: 'fill',
      source,
      'source-layer': 'water',
      paint: { 'fill-color': '#a9d5d1' },
    },
    {
      id: 'rivers',
      type: 'line',
      source,
      'source-layer': 'waterway',
      paint: {
        'line-color': '#97cbc6',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 16, 4],
      },
    },
    {
      id: 'borders',
      type: 'line',
      source,
      'source-layer': 'boundary',
      filter: ['<=', 'admin_level', 4],
      paint: {
        'line-color': '#93aa88',
        'line-dasharray': [4, 3],
        'line-width': 1,
      },
    },
    {
      id: 'buildings',
      type: 'fill',
      source,
      'source-layer': 'building',
      minzoom: 13,
      paint: {
        'fill-color': '#bfd5b3',
        'fill-outline-color': '#b6cdab',
        'fill-opacity': [
          'interpolate',
          ['linear'],
          ['zoom'],
          13,
          0,
          14,
          0.83,
          16,
          1,
        ],
      },
    },
    {
      id: 'rail',
      type: 'line',
      source,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['in', 'class', 'rail', 'transit'],
      paint: {
        'line-color': '#aabb9f',
        'line-dasharray': [3, 2],
        'line-width': 1.2,
      },
    },
    {
      id: 'paths',
      type: 'line',
      source,
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['==', 'class', 'path'],
      paint: {
        'line-color': '#fffef7',
        'line-dasharray': [2, 1],
        'line-width': 1.6,
      },
    },
    ...roads(true),
    ...roads(false),
    {
      id: 'street-names',
      type: 'symbol',
      source,
      'source-layer': 'transportation_name',
      minzoom: 10,
      filter: [
        'in',
        'class',
        'motorway',
        'trunk',
        'primary',
        'secondary',
        'tertiary',
        'minor',
        'service',
      ],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': name,
        'text-font': regular,
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          10,
          10,
          14,
          11,
          17,
          14,
        ],
        'text-max-angle': 30,
        'text-padding': 4,
      },
      paint: {
        'text-color': '#35492d',
        'text-halo-color': '#fffff7',
        'text-halo-width': 1.3,
      },
    },
    {
      id: 'landmarks',
      type: 'symbol',
      source,
      'source-layer': 'poi',
      minzoom: 14,
      filter: [
        'in',
        'class',
        'railway',
        'park',
        'hospital',
        'university',
        'museum',
      ],
      layout: {
        'text-field': name,
        'text-font': regular,
        'text-size': 12,
        'text-padding': 10,
        'text-max-width': 9,
      },
      paint: {
        'text-color': '#486c42',
        'text-halo-color': '#faffed',
        'text-halo-width': 1.3,
      },
    },
    place('neighbourhoods', ['suburb', 'neighbourhood', 'quarter'], 12, 18, 14),
    place('villages', ['village', 'hamlet'], 10, 15, 12),
    place('towns', ['town'], 7, 14, 13),
    place('cities', ['city'], 4, 13, 16),
    place('countries', ['country'], 1, 7, 14),
  ],
};
