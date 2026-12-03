import { AppRegistry } from 'react-native';
import { createRoot } from 'react-dom/client';
import React from 'react';
import App from './App';
import { redirectToCanonicalHost } from './src/utils/canonicalHost';

// Register the app
import Ionicons from 'react-native-vector-icons/Fonts/Ionicons.ttf';

function bootstrapWebApp() {
    if (redirectToCanonicalHost()) {
        return;
    }

    const iconFontStyles = `@font-face {
  src: url(${Ionicons});
  font-family: Ionicons;
}`;

    const style = document.createElement('style');
    style.type = 'text/css';
    if (style.styleSheet) {
        style.styleSheet.cssText = iconFontStyles;
    } else {
        style.appendChild(document.createTextNode(iconFontStyles));
    }
    document.head.appendChild(style);

    AppRegistry.registerComponent('RaahiApp', () => App);

    const rootTag = document.getElementById('root');
    if (rootTag) {
        AppRegistry.runApplication('RaahiApp', {
            initialProps: {},
            rootTag: rootTag,
        });
    }
}

bootstrapWebApp();
