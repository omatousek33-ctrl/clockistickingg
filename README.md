# In Proportion

A minimal square-canvas illustration of subjective time using Paul Janet's
proportional theory. Drag the clock hand with a finger or mouse, or use the
mouse wheel to change age. A visually hidden native age control remains
available to keyboard and screen-reader users. A whole-year age readout sits
at the center of the dial, and the current percentage appears in the corner.
The hand follows progress continuously without snapping to percentage marks,
flexing as it moves and tracing its tip around the dial. Milestone dots at 0%,
25%, 50%, 75%, and 100% fade in as the hand reaches them and fade out when it
moves back past them.
Black liquid rises from the bottom according to the lived
fraction. Foreground elements invert for contrast, then fade away from ages
72 to 80 until the entire screen is black.
After 4 seconds without interaction, the age readout counts up or down by one
year per second between 0 and 80 while the underlying age and liquid move smoothly;
dragging the hand or scrolling the wheel takes control immediately.
Supported browsers receive a short vibration when the displayed age changes.
iOS Safari does not expose web haptics, so vibrations are unavailable on iPhone
in the browser.
On page open, the browser asks for camera permission for blink detection.
After permission is granted, an on-device apparent-age estimate moves the hand
to the guessed age. This is only a rough guess, not a reliable measure of actual
age. The estimate and blink detection run locally; camera frames are not uploaded
or stored. Models load from jsDelivr and Google Cloud Storage. A detected blink
moves the age to 80 and immediately turns the camera off.
Background laughter starts at full volume at age 0 and fades to silence by
age 80. Audio starts after slider interaction to comply with browser autoplay
restrictions. Web Audio gain control keeps the fade working on iOS browsers
that ignore media-element volume changes.

The estimate stays at 0 through age 4, then follows
`ln(age / 4) / ln(80 / 4)`, capped at 100%. This normalized logarithmic model
places age 18 at about 50% and age 80 at 100%. The dial percentage follows the
displayed whole-year age, so age 18 consistently reads 50% while the liquid
continues interpolating smoothly. The percentage is an illustrative
perceptually experienced fraction, not a prediction of lifespan or a
scientific measurement of an individual's perception.

Audio: “Ambient sound children playing in a park 2026-05-19” by
SchlurcherBot, available on
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Ambient_sound_children_playing_in_a_park_2026-05-19.oga)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
