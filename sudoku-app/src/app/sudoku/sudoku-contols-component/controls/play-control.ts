import { Component } from '@angular/core';
import { IconControlComponent } from './icon-control/icon-control';
import { faPlay } from '@fortawesome/free-solid-svg-icons';

// No @Output here: the consumer binds (click) on this host, which Angular listens to
// natively — the button click inside icon-control bubbles up to it. Chaining an
// @Output through here fires the consumer's handler twice (once from the Output,
// once from the bubbled DOM click), which opens the picker twice per press.
@Component({
  selector: 'app-play-control',
  imports: [IconControlComponent],
  template: '<app-icon-control [faIcon]="faPlay"/>',
})
export class PlayControlComponent {
  faPlay = faPlay;
}
