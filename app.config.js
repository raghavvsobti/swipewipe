// Play distribution omits unrestricted storage, installed-app enumeration and APK operations.
const restricted = [
  'android.permission.MANAGE_EXTERNAL_STORAGE',
  'android.permission.QUERY_ALL_PACKAGES',
  'android.permission.REQUEST_DELETE_PACKAGES',
  'android.permission.PACKAGE_USAGE_STATS',
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.SYSTEM_ALERT_WINDOW',
];
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY !== '1') return config;
  const a = config.android || {};
  return {
    ...config,
    android: {
      ...a,
      permissions: (a.permissions || []).filter(p => !restricted.includes(p)),
      blockedPermissions: [...new Set([...(a.blockedPermissions || []), ...restricted])],
    },
  };
};
