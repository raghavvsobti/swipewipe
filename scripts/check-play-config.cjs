const assert = require('node:assert/strict');
const { expo } = require('../app.json');
const config = require('../app.config');
const before = process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY;
try {
  delete process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY;
  assert.deepEqual(config({ config: expo }), expo);
  process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY = '1';
  const play = config({ config: expo });
  assert.equal(play.android.package, expo.android.package);
  for (const permission of ['MANAGE_EXTERNAL_STORAGE', 'QUERY_ALL_PACKAGES',
    'REQUEST_DELETE_PACKAGES', 'PACKAGE_USAGE_STATS', 'REQUEST_INSTALL_PACKAGES', 'SYSTEM_ALERT_WINDOW']) {
    const name = 'android.permission.' + permission;
    assert.ok(!play.android.permissions.includes(name));
    assert.ok(play.android.blockedPermissions.includes(name));
  }
  assert.equal(expo.android.permissions.includes('android.permission.MANAGE_EXTERNAL_STORAGE'), true);
  console.log('Play and sideload configuration separation passed');
} finally {
  if (before === undefined) delete process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY;
  else process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY = before;
}
