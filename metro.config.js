const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require('nativewind/metro');
 
const config = getDefaultConfig(__dirname)

// Bundle the bundled SQLite database and the web WASM runtime as app assets
config.resolver.assetExts.push('db', 'sqlite', 'wasm')
 
module.exports = withNativeWind(config, { input: './global.css' })