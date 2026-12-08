import { Routes } from '@angular/router';
import { authGuard, mfaPendingGuard } from './core/auth/auth.guard';
import { mfaLeaveGuard } from './features/auth/mfa/mfa-leave.guard';
import { MainLayoutComponent } from './core/layout/main-layout/main-layout.component';
import { PublicLayoutComponent } from './core/layout/public-layout/public-layout.component';

const setPassword = () =>
  import('./features/auth/account/set-password.component').then((m) => m.SetPasswordComponent);

export const routes: Routes = [
  // Authenticated area (main-layout, topmenu mode="authenticated")
  {
    path: '',
    canActivate: [authGuard],
    component: MainLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'chat' },
      {
        path: 'chat',
        loadComponent: () => import('./features/chat/chat.component').then((m) => m.ChatComponent),
        data: { titleKey: 'chrome.nav.chat' },
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent),
        data: { titleKey: 'chrome.user.profile' },
      },
    ],
  },

  // Public / auth area (public-layout, topmenu mode="public")
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      {
        path: 'login',
        data: { titleKey: 'login.title' },
        loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent),
      },
      {
        path: 'mfa',
        canActivate: [mfaPendingGuard],
        canDeactivate: [mfaLeaveGuard],
        data: { titleKey: 'mfa.title' },
        loadComponent: () => import('./features/auth/mfa/mfa.component').then((m) => m.MfaComponent),
      },
      {
        path: 'forgot-password',
        data: { titleKey: 'account.forgot_title' },
        loadComponent: () =>
          import('./features/auth/account/forgot-password.component').then((m) => m.ForgotPasswordComponent),
      },
      // Links in the mails carry the user's language: /<lang>/invite/<key>
      { path: ':lang/invite/:key', data: { titleKey: 'account.invite_title', invite: true }, loadComponent: setPassword },
      { path: ':lang/reset/:key', data: { titleKey: 'account.reset_title' }, loadComponent: setPassword },
    ],
  },

  { path: '**', redirectTo: '' },
];
