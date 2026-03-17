import { Routes } from '@angular/router';
import { Landing } from './landing/landing';
import { Main } from './main/main';
import { authGuard } from './auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: Landing },
  { path: 'app', component: Main, canActivate: [authGuard] },
  { path: '**', redirectTo: 'login' },
];
