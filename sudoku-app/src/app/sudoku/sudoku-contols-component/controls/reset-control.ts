import { Component } from '@angular/core';
import { IconControlComponent } from './icon-control/icon-control';
import { faArrowRotateRight } from '@fortawesome/free-solid-svg-icons';

// See play-control.ts: no @Output — the consumer's (click) binding is a native DOM
// listener on this host, and the button click inside icon-control bubbles to it.
@Component({
  selector: 'app-reset-control',
  imports: [IconControlComponent],
  template: '<app-icon-control [faIcon]="faArrowRotateRight"/>',
})
export class ResetControlComponent {
  faArrowRotateRight = faArrowRotateRight;
}
