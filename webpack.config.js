/**
 * Maou Redux → 安卓 bundle 构建配置
 *
 * 从 /root/maou-build-122/webpack.config.js 移植，做了两处必要调整：
 *
 * 1) 路径参数化：游戏源码目录由环境变量 GAME_DIR 指定（默认 ./game），
 *    产物写到 OUT_DIR（默认 ./dist）。原版写死 __dirname，搬进 CI 会找错目录。
 *
 * 2) 保留原版两个关键修复，别删：
 *    - DefinePlugin 的 process 必须带 versions: {} ——
 *      新版的 ere/utils/text-style.js 会读 process.versions.electron，
 *      缺了就 `Cannot read properties of undefined`。补空对象后引擎
 *      判定为非 Electron，正好符合安卓环境。
 *    - minimizer 显式 parallel: 1 —— 默认按 cpus-1 起 Terser 进程，
 *      每个都继承 --max-old-space-size。32MB 主包会把机器内存打爆。
 */
const { resolve } = require('path');
const EreWebpackPlugin = require('ere-webpack-plugin');
const webpack = require('webpack');
const { createRequire } = require('module');

function require_from_webpack(name) {
  return createRequire(require.resolve('webpack'))(name);
}

const GAME_DIR = resolve(process.env.GAME_DIR || 'game');
const OUT_DIR = resolve(process.env.OUT_DIR || 'dist');

module.exports = {
  context: resolve(GAME_DIR, 'ere/'),
  entry: {
    era: { import: './era-electron.js', library: { name: '_era', type: 'self' } },
    main: {
      dependOn: 'era',
      import: './main.js',
      library: { name: 'game', type: 'self' },
    },
  },
  mode: 'production',
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.js$/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: [
              ['@babel/preset-env', { modules: false, targets: { chrome: '60' }, useBuiltIns: false }],
            ],
          },
        },
      },
    ],
  },
  output: { path: OUT_DIR, filename: '[name].bundle.js' },
  performance: { hints: false },
  optimization: {
    minimize: true,
    minimizer: [
      new (require_from_webpack('minimizer-webpack-plugin'))({
        parallel: 1,
        terserOptions: { compress: true, mangle: true },
      }),
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      process: JSON.stringify({ env: {}, argv: [], pid: 0, versions: {} }),
    }),
    // root 必须显式传 GAME_DIR：
    // 插件默认用 process.cwd() 找静态数据目录（yml/json/csv）。CI 里 cwd 是
    // 仓库根目录、数据在 game/yml，不传就报「找不到任何静态数据目录」。
    // static.json 会作为 webpack asset 一起发到 OUT_DIR，不用单独搬运。
    new EreWebpackPlugin({ root: GAME_DIR }),
  ],
  resolve: { alias: { '#': resolve(GAME_DIR, 'ere/') } },
};
