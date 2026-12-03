import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { NewRequestPage } from './NewRequestPage';

describe('NewRequestPage', () => {
  it('renders the three application category cards with links to each form', () => {
    render(
      <MemoryRouter initialEntries={['/requests/new']}>
        <NewRequestPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: 'Create a new application' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Choose the official payment or reimbursement category'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('link', {
        name: 'Start application for General reimbursement',
      }),
    ).toHaveAttribute('href', '/requests/new/general-reimbursement');
    expect(
      screen.getByRole('link', {
        name: 'Start application for Paper setting / marking',
      }),
    ).toHaveAttribute('href', '/requests/new/paper-marking');
    expect(
      screen.getByRole('link', {
        name: 'Start application for Examination duty',
      }),
    ).toHaveAttribute('href', '/requests/new/examination-duty');
  });

  it('preserves legacy paper marking draft URLs on /requests/new?draftId=...', () => {
    render(
      <MemoryRouter initialEntries={['/requests/new?draftId=not-a-uuid']}>
        <NewRequestPage />
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole('heading', { name: 'Create a new application' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /Paper setting & marking payment/i,
      }),
    ).toBeInTheDocument();
  });
});
