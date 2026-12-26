<?php
// Removes this plugin's light groups, live view and layout file through FPP's own API.
$base = getenv('WINDOW_LIGHTS_API') ?: 'http://localhost/api/';
$plugin = basename(dirname(__DIR__, 2)); // the folder FPP installed the repository into

function call($path, $method = 'GET', $body = null)
{
    global $base;
    $o = array('method' => $method, 'timeout' => 20, 'ignore_errors' => true);
    if ($body !== null) {
        $o['content'] = $body;
        $o['header'] = 'Content-Type: application/json';
    }
    $text = @file_get_contents($base . $path, false, stream_context_create(array('http' => $o)));
    $ok = $text !== false && isset($http_response_header) && preg_match('/ 2\d\d/', $http_response_header[0]);
    return $ok ? $text : null;
}

// Objects, not arrays, so an empty {} in someone's settings is not saved back as [].
$file = json_decode((string) call('configfile/model-overlays.json'));
if (is_object($file) && isset($file->models) && is_array($file->models)) {
    $keep = array_values(array_filter($file->models, function ($m) {
        return !(isset($m->Name) && preg_match('/^Windows ((All|Left|Middle|Right)( Top| Bottom)?|Loop)$/', $m->Name));
    }));
    if (count($keep) !== count($file->models)) {
        $file->models = $keep;
        call('models', 'POST', json_encode($file));
    }
}

$setting = json_decode((string) call("plugin/$plugin/settings/liveOutput"));
$change = isset($setting->liveOutput) ? $setting->liveOutput : '';
$out = json_decode((string) call('channel/output/co-other'));
if (($change === 'added' || $change === 'enabled') && is_object($out) && isset($out->channelOutputs) && is_array($out->channelOutputs)) {
    foreach ($out->channelOutputs as $i => $o) {
        if (isset($o->type) && $o->type === 'HTTPVirtualDisplay3D') {
            if ($change === 'added') {
                array_splice($out->channelOutputs, $i, 1);
            } else {
                $o->enabled = 0;
            }
            call('channel/output/co-other', 'POST', json_encode($out));
            break;
        }
    }
    call("plugin/$plugin/settings/liveOutput", 'POST', 'none');
}

if (strpos((string) call('configfile/virtualdisplaymap'), '# Made by fpp-window-lights') === 0) {
    call('configfile/virtualdisplaymap', 'DELETE');
}
call("plugin/$plugin/settings/added", 'POST', '0');
