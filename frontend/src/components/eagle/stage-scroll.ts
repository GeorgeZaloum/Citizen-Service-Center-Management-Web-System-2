/**
 * How far the hero has scrolled away (0 at rest, 1 once it has left the screen). The hero writes it;
 * inside the scene the eagle then rises and tips back in front of the velvet, which stays where it
 * is: two layers at two depths moving at two speeds (true 3D parallax, nothing shrinks).
 */
export const stageScroll = { progress: 0 };
