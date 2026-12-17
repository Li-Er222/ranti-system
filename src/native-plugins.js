/**
 * 原生容器插件入口（仅用于 Android / iOS 打包，不参与 PWA 运行）。
 * tools/build-native.mjs 会用 esbuild 把它打成 IIFE：
 *   www/js/vendor/capacitor-plugins.js
 * 打包后的脚本会在 app.js 之前执行，注册 Capacitor 桥与各原生插件，
 * 供 js/app.js 的 nativePlugin(name) 读取 window.Capacitor.Plugins[name]。
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { StatusBar } from '@capacitor/status-bar';

// import 时各插件的 registerPlugin 已经写入 Capacitor.Plugins，这里再显式挂一次，避免被打包器 tree-shake 掉。
Object.assign(Capacitor.Plugins, {
  App,
  Filesystem,
  LocalNotifications,
  Share,
  StatusBar,
});
