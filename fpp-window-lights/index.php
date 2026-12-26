<?php
$plugin = basename(dirname(__DIR__)); // the folder FPP installed the repository into
$file = function ($name) use ($plugin) {
    return 'plugin.php?plugin=' . rawurlencode($plugin) . '&nopage=1&file=' . basename(__DIR__) . '/app/' . $name;
};
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Window lights</title>
<link rel="stylesheet" href="<?= $file('app.css') ?>">
</head>
<body>
<?php readfile(__DIR__ . '/app/body.html'); ?>
<script>
window.WINDOW_LIGHTS = {
    plugin: <?= json_encode($plugin) ?>,
    wasm: function () { return fetch(<?= json_encode($file('effects.wasm')) ?>).then(function (r) { if (!r.ok) throw new Error('effects file missing'); return r.arrayBuffer(); }); }
};
</script>
<script src="<?= $file('core.js') ?>"></script>
<script src="<?= $file('engine.js') ?>"></script>
<script src="<?= $file('shows.js') ?>"></script>
<script src="<?= $file('calendar.js') ?>"></script>
<script src="<?= $file('schedule.js') ?>"></script>
<script src="<?= $file('screens.js') ?>"></script>
<script src="<?= $file('app.js') ?>"></script>
</body>
</html>
