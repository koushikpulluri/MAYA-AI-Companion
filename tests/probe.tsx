import { renderToStaticMarkup } from 'react-dom/server';
import { defaults } from '../src/shared/defaults';

export { defaults };
export {keyGreen,motionFor,validateClip} from '../src/renderer/motion';
export function renderProbe() {
  return renderToStaticMarkup(<span data-theme={defaults.theme}>MAYA</span>);
}
export { level, Capture, micError } from '../src/renderer/audio';
export { SpeakerTest, outputs, speakerError } from '../src/renderer/playback';
export {Exchange, decode, cached, usage, clearProfileState} from '../src/renderer/exchange';
export {Segmenter,trainingExample,feature,distance,matches} from '../src/renderer/detector';
export {WakeInput} from '../src/renderer/wakeInput';

export {validateModel,angles} from '../src/renderer/avatarFile';
export {cards} from '../src/renderer/cards';
export {reviewChat} from '../src/shared/review';
