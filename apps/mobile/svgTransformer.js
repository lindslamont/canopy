const transformer = require('metro-react-native-babel-transformer');

// Keep the original SVG markup, including its CSS keyframes and timing.
exports.transform = (input) => {
  if (!input.filename.endsWith('.svg')) return transformer.transform(input);
  return transformer.transform({
    ...input,
    src: `module.exports = ${JSON.stringify(input.src)};`,
  });
};
