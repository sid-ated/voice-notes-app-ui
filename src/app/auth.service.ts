import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

export interface User {
  username: string;
  token: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly TOKEN_KEY = 'vn_token';
  private readonly USER_KEY = 'vn_user';

  // signal is new intorduction of angular 16, it is used to create a reactive state that can be shared across components. 
  // It allows us to manage and react to changes in the user state efficiently. 
  // Justification for not using BehaviorSubject is that signals are more lightweight and easier to use for simple state management scenarios like this, 
  // without the overhead of observables and subscriptions.

  private _user = signal<User | null>(this.loadUser()); 
  readonly user = this._user.asReadonly();

  constructor(private router: Router) {}

  private loadUser(): User | null {
    try {
      const raw = localStorage.getItem(this.USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  login(username: string, token: string): void {
    const user: User = { username, token };
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    localStorage.setItem(this.TOKEN_KEY, token);
    this._user.set(user);
  }

  logout(): void {
    localStorage.removeItem(this.USER_KEY);
    localStorage.removeItem(this.TOKEN_KEY);
    this._user.set(null);
    this.router.navigate(['/login']);
  }

  isLoggedIn(): boolean {
    return !!this._user();
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }
}
