import { Routes } from '@angular/router';
import { authGuard, mfaPendingGuard } from './core/auth/auth.guard';
import { adminGuard } from './features/admin/admin.guard';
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
        path: 'rules',
        loadComponent: () => import('./features/rules/rules.component').then((m) => m.RulesComponent),
        data: { titleKey: 'chrome.nav.rules' },
      },
      {
        path: 'rules/article/:id',
        loadComponent: () => import('./features/rules/article.component').then((m) => m.ArticleComponent),
        data: { titleKey: 'chrome.nav.rules' },
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/admin/admin-shell.component').then((m) => m.AdminShellComponent),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'versions' },
          {
            path: 'versions',
            loadComponent: () => import('./features/admin/versions.component').then((m) => m.VersionsComponent),
            data: { titleKey: 'admin.nav.versions' },
          },
          {
            path: 'interpretations',
            loadComponent: () => import('./features/admin/interpretations.component').then((m) => m.InterpretationsComponent),
            data: { titleKey: 'admin.nav.interpretations' },
          },
          {
            path: 'glossary',
            loadComponent: () => import('./features/admin/glossary.component').then((m) => m.GlossaryComponent),
            data: { titleKey: 'admin.nav.glossary' },
          },
          {
            path: 'feedback',
            loadComponent: () => import('./features/admin/feedback.component').then((m) => m.FeedbackComponent),
            data: { titleKey: 'admin.nav.feedback' },
          },
          {
            path: 'questions',
            loadComponent: () => import('./features/admin/questions.component').then((m) => m.QuestionsComponent),
            data: { titleKey: 'admin.nav.questions' },
          },
          {
            path: 'users',
            loadComponent: () => import('./features/admin/users.component').then((m) => m.UsersComponent),
            data: { titleKey: 'admin.nav.users' },
          },
          {
            path: 'plans',
            loadComponent: () => import('./features/admin/plans.component').then((m) => m.PlansComponent),
            data: { titleKey: 'admin.nav.plans' },
          },
          {
            path: 'costs',
            loadComponent: () => import('./features/admin/costs.component').then((m) => m.CostsComponent),
            data: { titleKey: 'admin.nav.costs' },
          },
        ],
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
      {
        path: 'register',
        data: { titleKey: 'account.register_title' },
        loadComponent: () => import('./features/auth/account/register.component').then((m) => m.RegisterComponent),
      },
      // Links in the mails carry the user's language: /<lang>/invite/<key>
      { path: ':lang/invite/:key', data: { titleKey: 'account.invite_title', invite: true }, loadComponent: setPassword },
      // Registration: the same key as an invitation, its own words.
      { path: ':lang/signup/:key', data: { titleKey: 'account.signup_title', invite: true, signup: true }, loadComponent: setPassword },
      // « You already have an account »: the mail points here.
      {
        path: ':lang/forgot-password',
        data: { titleKey: 'account.forgot_title' },
        loadComponent: () =>
          import('./features/auth/account/forgot-password.component').then((m) => m.ForgotPasswordComponent),
      },
      { path: ':lang/reset/:key', data: { titleKey: 'account.reset_title' }, loadComponent: setPassword },
    ],
  },

  { path: '**', redirectTo: '' },
];
