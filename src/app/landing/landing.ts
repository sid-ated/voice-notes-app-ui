import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthApi } from '../api';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  username = '';
  password = '';
  loading = signal(false);
  error = signal('');

  constructor(
    private authApi: AuthApi,
    private auth: AuthService,
    private router: Router
  ) {
    if (this.auth.isLoggedIn()) this.router.navigate(['/app']);
  }

  login(): void {
    if (!this.username.trim() || !this.password.trim()) {
      this.error.set('Please enter username and password.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.authApi.login({ username: this.username, password: this.password }).subscribe({
      next: (res) => {
        this.auth.login(res.username, res.token);
        this.router.navigate(['/app']);
      },
      error: () => {
        this.error.set('Invalid credentials. Please try again.');
        this.loading.set(false);
      },
    });
  }
}
