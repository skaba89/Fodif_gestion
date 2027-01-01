import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { maskedCount, textProblem } from '../src/directory/directory-policy';
import { NeedDto } from '../src/directory/dto/directory.dto';

const need = (values: object = {}) => plainToInstance(NeedDto, {
  titre: 'Sachets alimentaires', description: 'Fabrication de sachets pour 2026-2027.', maillon: 'PRODUCTION', contactEmail: 'contact@pme.example', accord: true, dateLimite: '2027-06-30', ...values,
});

describe('Directory policy', () => {
  it.each(['Capacité de 10 000 000 sachets en 2026-2027', 'Norme ISO 22000, livraison en 48 h', 'Commande minimale : 5 000 000 GNF'])('accepts a business text: %s', (description) => {
    expect(textProblem(need({ description }))).toBeNull();
  });

  it.each(['Appelez le 620 00 00 00', 'Tél. +224 620-00-00-00', 'Compte 001234567890', 'IBAN FR76ABCD EFGH IJKL', 'Écrire à moi@exemple.com', 'Voir https://exemple.com'])('refuses personal or bank data: %s', (description) => {
    expect(textProblem(need({ description }))).toContain('Retirez');
    expect(textProblem(need({ titre: description }))).toContain('Retirez');
  });

  it('requires the agreement and a known activity', () => {
    const errors = (values: object) => validateSync(need(values)).map((error) => error.property).sort();
    expect(errors({})).toEqual([]);
    expect(errors({ accord: false, maillon: 'AUTRE', contactEmail: 'x', dateLimite: '2027-02-30' })).toEqual(['accord', 'contactEmail', 'dateLimite', 'maillon']);
  });

  it('does not give the size of a very small group', () => {
    expect([1, 2, 3, 40].map(maskedCount)).toEqual(['moins de 3', 'moins de 3', '3', '40']);
  });
});
