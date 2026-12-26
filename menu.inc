<?php
// FPP looks for this file at the top of the repository; the plugin itself is in fpp-window-lights.
// One entry, in FPP's Status/Control menu. nopage=1 gives the page its own full screen.
if ($menu === 'status') {
    printf("<li><a href='plugin.php?plugin=%s&page=fpp-window-lights/index.php&nopage=1'>Window lights</a></li>\n", $plugin);
}
