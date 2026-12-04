const CACHE = 'camp55-e0828f35';
const ASSETS = ["./", "index.html", "style.css?v=e0828f35", "app.js?v=e0828f35", "data.js?v=e0828f35", "manifest.webmanifest", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "img/Barbell_Bench_Press_-_Medium_Grip_0.jpg", "img/Barbell_Bench_Press_-_Medium_Grip_1.jpg", "img/Barbell_Curl_0.jpg", "img/Barbell_Curl_1.jpg", "img/Barbell_Hip_Thrust_0.jpg", "img/Barbell_Hip_Thrust_1.jpg", "img/Barbell_Shrug_0.jpg", "img/Barbell_Shrug_1.jpg", "img/Barbell_Squat_0.jpg", "img/Barbell_Squat_1.jpg", "img/Bent_Over_Barbell_Row_0.jpg", "img/Bent_Over_Barbell_Row_1.jpg", "img/Bicycling_Stationary_0.jpg", "img/Bicycling_Stationary_1.jpg", "img/Butterfly_0.jpg", "img/Butterfly_1.jpg", "img/Cable_Crunch_0.jpg", "img/Cable_Crunch_1.jpg", "img/Cable_Rope_Overhead_Triceps_Extension_0.jpg", "img/Cable_Rope_Overhead_Triceps_Extension_1.jpg", "img/Dips_-_Triceps_Version_0.jpg", "img/Dips_-_Triceps_Version_1.jpg", "img/Dumbbell_Incline_Row_0.jpg", "img/Dumbbell_Incline_Row_1.jpg", "img/Dumbbell_Lunges_0.jpg", "img/Dumbbell_Lunges_1.jpg", "img/EZ-Bar_Skullcrusher_0.jpg", "img/EZ-Bar_Skullcrusher_1.jpg", "img/Face_Pull_0.jpg", "img/Face_Pull_1.jpg", "img/Hack_Squat_0.jpg", "img/Hack_Squat_1.jpg", "img/Hammer_Curls_0.jpg", "img/Hammer_Curls_1.jpg", "img/Hanging_Leg_Raise_0.jpg", "img/Hanging_Leg_Raise_1.jpg", "img/Hyperextensions_Back_Extensions_0.jpg", "img/Hyperextensions_Back_Extensions_1.jpg", "img/Incline_Cable_Flye_0.jpg", "img/Incline_Cable_Flye_1.jpg", "img/Incline_Dumbbell_Curl_0.jpg", "img/Incline_Dumbbell_Curl_1.jpg", "img/Incline_Dumbbell_Press_0.jpg", "img/Incline_Dumbbell_Press_1.jpg", "img/Leg_Press_0.jpg", "img/Leg_Press_1.jpg", "img/One_Arm_Lat_Pulldown_0.jpg", "img/One_Arm_Lat_Pulldown_1.jpg", "img/One_Leg_Barbell_Squat_0.jpg", "img/One_Leg_Barbell_Squat_1.jpg", "img/Plank_0.jpg", "img/Plank_1.jpg", "img/Reverse_Machine_Flyes_0.jpg", "img/Reverse_Machine_Flyes_1.jpg", "img/Romanian_Deadlift_0.jpg", "img/Romanian_Deadlift_1.jpg", "img/Seated_Bent-Over_Rear_Delt_Raise_0.jpg", "img/Seated_Bent-Over_Rear_Delt_Raise_1.jpg", "img/Seated_Calf_Raise_0.jpg", "img/Seated_Calf_Raise_1.jpg", "img/Seated_Leg_Curl_0.jpg", "img/Seated_Leg_Curl_1.jpg", "img/Seated_Palm-Up_Barbell_Wrist_Curl_0.jpg", "img/Seated_Palm-Up_Barbell_Wrist_Curl_1.jpg", "img/Side_Lateral_Raise_0.jpg", "img/Side_Lateral_Raise_1.jpg", "img/Smith_Machine_Incline_Bench_Press_0.jpg", "img/Smith_Machine_Incline_Bench_Press_1.jpg", "img/Stairmaster_0.jpg", "img/Stairmaster_1.jpg", "img/Standing_Barbell_Calf_Raise_0.jpg", "img/Standing_Barbell_Calf_Raise_1.jpg", "img/Standing_Low-Pulley_Deltoid_Raise_0.jpg", "img/Standing_Low-Pulley_Deltoid_Raise_1.jpg", "img/Standing_Military_Press_0.jpg", "img/Standing_Military_Press_1.jpg", "img/Standing_One-Arm_Cable_Curl_0.jpg", "img/Standing_One-Arm_Cable_Curl_1.jpg", "img/T-Bar_Row_with_Handle_0.jpg", "img/T-Bar_Row_with_Handle_1.jpg", "img/Triceps_Pushdown_-_Rope_Attachment_0.jpg", "img/Triceps_Pushdown_-_Rope_Attachment_1.jpg", "img/Walking_Treadmill_0.jpg", "img/Walking_Treadmill_1.jpg", "img/Weighted_Pull_Ups_0.jpg", "img/Weighted_Pull_Ups_1.jpg"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put('./', cp)); return r; }).catch(() => caches.match('./').then(r => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return res;
  })));
});
