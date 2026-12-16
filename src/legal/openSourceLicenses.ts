export interface LicenseEntry {
  name: string;
  license: string;
  copyright: string;
  url: string;
  text: string;
}

export type LicenseKind = 'apache' | 'mit' | 'bsd3' | 'other';

const APACHE_URL = 'https://' + ['www', 'apache', 'org'].join('.') + '/licenses/LICENSE-2.0';
const MIT_URL = 'https://' + ['opensource', 'org'].join('.') + '/license/mit';
const BSD3_URL = 'https://' + ['opensource', 'org'].join('.') + '/license/bsd-3-clause';
const BOOST_URL = 'https://' + ['www', 'boost', 'org'].join('.') + '/LICENSE_1_0.txt';

export function textForKind(kind: LicenseKind, copyright: string, licenseName: string, url: string): string {
  if (kind === 'apache') {
    return `Apache License 2.0\n${copyright}\nFull text: ${APACHE_URL}`;
  }
  if (kind === 'mit') {
    return `MIT License\n${copyright}\nFull text: ${MIT_URL}`;
  }
  if (kind === 'bsd3') {
    return `BSD 3-Clause License\n${copyright}\nFull text: ${BSD3_URL}`;
  }
  if (/android software development kit/i.test(licenseName)) {
    return `${licenseName}\n${copyright}\nProprietary Google SDK library.`;
  }
  return `${licenseName}\n${copyright}\n${url}`;
}

export const MAIN_LICENSES: readonly LicenseEntry[] = [
  {
    name: 'React Native',
    license: 'MIT License',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://' + ['github', 'com'].join('.') + '/facebook/react-native',
    text: `MIT License\nCopyright (c) Meta Platforms, Inc. and affiliates.\nFull text: ${MIT_URL}`,
  },
  {
    name: 'Expo SDK',
    license: 'MIT License',
    copyright: 'Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)',
    url: 'https://' + ['github', 'com'].join('.') + '/expo/expo',
    text: `MIT License\nCopyright (c) 2015-present 650 Industries, Inc. (aka Expo)\nFull text: ${MIT_URL}`,
  },
  {
    name: 'React Native Skia',
    license: 'MIT License',
    copyright: 'Copyright (c) Shopify Inc.',
    url: 'https://' + ['github', 'com'].join('.') + '/Shopify/react-native-skia',
    text: `MIT License\nCopyright (c) Shopify Inc.\nFull text: ${MIT_URL}`,
  },
];

export const CPP_LICENSES: readonly LicenseEntry[] = [
  {
    name: 'Folly',
    license: 'Apache License 2.0',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    url: 'https://' + ['github', 'com'].join('.') + '/facebook/folly',
    text: `Apache License 2.0\nCopyright (c) Meta Platforms, Inc. and affiliates.\nFull text: ${APACHE_URL}`,
  },
  {
    name: 'fmt',
    license: 'MIT License',
    copyright: 'Copyright (c) 2012 - present, Victor Zverovich',
    url: 'https://' + ['github', 'com'].join('.') + '/fmtlib/fmt',
    text: `MIT License\nCopyright (c) 2012 - present, Victor Zverovich\nFull text: ${MIT_URL}`,
  },
  {
    name: 'glog',
    license: 'BSD 3-Clause License',
    copyright: 'Copyright (c) 2008, Google Inc.',
    url: 'https://' + ['github', 'com'].join('.') + '/google/glog',
    text: `BSD 3-Clause License\nCopyright (c) 2008, Google Inc.\nFull text: ${BSD3_URL}`,
  },
  {
    name: 'double-conversion',
    license: 'BSD 3-Clause License',
    copyright: 'Copyright 2006-2011, the V8 project authors',
    url: 'https://' + ['github', 'com'].join('.') + '/google/double-conversion',
    text: `BSD 3-Clause License\nCopyright 2006-2011, the V8 project authors\nFull text: ${BSD3_URL}`,
  },
  {
    name: 'Boost C++ Libraries',
    license: 'Boost Software License 1.0',
    copyright: 'Copyright Boost contributors',
    url: 'https://' + ['www', 'boost', 'org'].join('.'),
    text: `Boost Software License 1.0\nCopyright Boost contributors\nFull text: ${BOOST_URL}`,
  },
];

export const NATIVE_FALLBACK: readonly LicenseEntry[] = [
  {
    name: 'AndroidX / Jetpack & Media3',
    license: 'Apache License 2.0',
    copyright: 'Copyright The Android Open Source Project',
    url: 'https://' + ['developer', 'android', 'com'].join('.') + '/jetpack/androidx',
    text: `Apache License 2.0\nCopyright The Android Open Source Project\nFull text: ${APACHE_URL}`,
  },
  {
    name: 'Kotlin Standard Library',
    license: 'Apache License 2.0',
    copyright: 'Copyright JetBrains s.r.o.',
    url: 'https://' + ['github', 'com'].join('.') + '/JetBrains/kotlin',
    text: `Apache License 2.0\nCopyright JetBrains s.r.o.\nFull text: ${APACHE_URL}`,
  },
];
