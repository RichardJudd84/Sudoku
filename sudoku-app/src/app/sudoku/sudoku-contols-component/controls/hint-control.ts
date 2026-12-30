import { Component } from '@angular/core';
import { IconControlComponent } from './icon-control/icon-control';
import { faLightbulb } from '@fortawesome/free-regular-svg-icons';

// See play-control.ts: no @Output — the consumer's (click) binding is a native DOM
// listener on this host, and the button click inside icon-control bubbles to it.
@Component({
  selector: 'app-hint-control',
  imports: [IconControlComponent],
  template: '<app-icon-control [faIcon]="faLightbulb"/>',
})
export class HintControlComponent {
  faLightbulb = faLightbulb;
}