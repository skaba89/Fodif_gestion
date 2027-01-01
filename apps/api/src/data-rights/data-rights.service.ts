import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { DataRightsRepository } from './data-rights.repository';

/** Said in the file itself: what is not in it, and why. */
const EXPORT_LIMITS = [
  'Les fichiers déposés et les photos de visite ne sont pas joints : seules leurs informations figurent ici. Demandez une copie au FODIP.',
  'Les notes internes, les scores, les avis du comité, le nom des agents et l’identité des autres entreprises ne sont pas inclus.',
  'Les totaux de trésorerie partagés sont supprimés quand l’accord est retiré ; seules les dates de l’accord restent.',
];

@Injectable()
export class DataRightsService {
  constructor(private readonly dataRights: DataRightsRepository) {}

  /**
   * Assembles everything the platform holds that is tied to the caller's own account: their
   * profile and messages, and - for a PME account - the enterprise record, its dirigeants, its
   * dossiers and everything attached to them (see DataRightsRepository#exportActivity).
   * A partner-bank or FODIP-staff account has no entrepriseId, so those sections are simply
   * omitted rather than guessed at from another scope.
   */
  async exportOwnData(user: AuthenticatedUser) {
    const profile = await this.dataRights.exportProfile(user.sub);
    if (!profile) throw new NotFoundException('User not found');

    const entreprise = user.entrepriseId ? await this.dataRights.exportEnterprise(user.entrepriseId) : null;
    const dirigeants = user.entrepriseId ? await this.dataRights.exportDirigeants(user.entrepriseId) : [];
    const dossiers = user.entrepriseId ? await this.dataRights.exportDossiers(user.entrepriseId) : [];

    const activite = entreprise && user.entrepriseId ? await this.dataRights.exportActivity(user.entrepriseId) : null;
    const communications = await this.dataRights.exportCommunications(user.sub);

    await this.dataRights.auditExport(user.sub);

    return {
      generatedAt: new Date().toISOString(),
      profile,
      communications,
      ...(entreprise ? { entreprise, dirigeants, dossiers, ...activite } : {}),
      limites: EXPORT_LIMITS,
    };
  }

  async anonymizeUser(actorId: string, targetId: string) {
    const result = await this.dataRights.anonymize(actorId, targetId);
    if ('error' in result) {
      if (result.error === 'NOT_FOUND') throw new NotFoundException('User not found');
      if (result.error === 'ALREADY_ANONYMIZED') throw new ConflictException(result.error);
      throw new ForbiddenException(result.error);
    }
    return result;
  }
}
