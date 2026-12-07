# Noise Forcing

Open index.html in a browser for an offline preview on this Mac.
Double-click Start.command to serve the site at http://127.0.0.1:18933/ and open the default browser.
Keep the Terminal window open while using the server. Press Control-C to stop.

The Python server discovers image and video comparisons under media/ on each refresh.
The offline version uses the catalog.js snapshot. Featured videos are browser-compatible
H.264 copies. Their posters are frames from the corresponding clips.

The opening section uses a scrolling video wall with seven clips per row.
The background pause control pauses the videos and the scrolling. Reduced-motion
preferences and off-screen playback are respected.

## Method animation

The project page plays the default storyboard once when the Method figure
comes into view. Visitors can pause, replay, or open the full static figure.
Reduced-motion preferences disable autoplay.

Add `?method-editor=1` to the site URL to open the editor. The storyboard
reveals the student stages from left to right, then wipes in the re-noising
arrows on both rows together, followed by both noisy images. The NCC contour
backgrounds fade in together before four passes along the perturbation and
recovery curves. HNG shows a static noise
axis before revealing the DMD and GAN ranges together from left to right. Select or
draw regions, group and reorder steps, and adjust effects, timing, or the NCC
lap count before previewing.
Existing local drafts still load; use the storyboard reset button to preview
the new defaults without overwriting a saved draft. Drafts can also be exported
as JSON. Local drafts do not affect playback on the project page.

## Comparison prompt highlights

Add `?prompt-editor=1` to open the prompt editor. Select words directly in a
comparison prompt, then click the mark or unmark button below it. The change
appears immediately and saves a draft in the current browser. Export or
import the JSON configuration to move a draft between browsers.

The project page only displays the approved configuration embedded in
`index.html` (`published-prompt-highlights`). Drafts never publish automatically.
