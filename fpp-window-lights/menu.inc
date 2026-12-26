<?php
// One entry, in FPP's Status/Control menu. nopage=1 gives the page its own full screen.
if ($menu === 'status') {
    printf("<li><a href='plugin.php?plugin=%s&page=index.php&nopage=1'>Window lights</a></li>\n", $plugin);
}
