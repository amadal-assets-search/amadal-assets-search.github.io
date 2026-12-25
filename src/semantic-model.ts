export const MODEL = { id: 'Xenova/multilingual-e5-small', revision: '761b726dd34fb83930e26aab4e9ac3899aa1fa78', mb: 135 };
/** Optional and experimental: matches words with what a picture shows. English only, so it is given the planned keywords and never the sentence. */
export const CLIP = { id: 'Xenova/clip-vit-base-patch32', revision: '6b7c523703ae26e39be4b03774966f8571c7f523', mb: 157 };
/** Optional: writes down a voice-over with the time of every word. A small general model, so Darija comes out rough; the script stays the reference. */
export const WHISPER = { id: 'onnx-community/whisper-base_timestamped', revision: '608c49e61301901684bc36cac8f74b95ff6b5a8e', mb: 80 };
