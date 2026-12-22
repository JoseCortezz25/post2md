import { defineContentScript } from 'wxt/utils/define-content-script';
import { mountControls } from './controls';
import './style.css';

export default defineContentScript({
  matches: ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'].map(host => `https://${host}/*`),
  runAt: 'document_idle',
  main(ctx) {
    ctx.onInvalidated(mountControls());
  },
});
