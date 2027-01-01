import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AgentApplicationsService } from '../agent-applications/agent-applications.service';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { checkMonth, missingMonths, parseReport } from './cash-flow-contract';
import { CashFlowRepository } from './cash-flow.repository';
import { ManualMonthDto } from './dto/manual-month.dto';
import { KORA_CONNECTOR, KoraConnector } from './kora-connector';

const TIMEOUT_MS = 10_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

@Injectable()
export class CashFlowService {
  private readonly logger = new Logger(CashFlowService.name);

  constructor(
    private readonly cashFlow: CashFlowRepository,
    @Inject(KORA_CONNECTOR) private readonly kora: KoraConnector | null,
    private readonly applications: AgentApplicationsService,
  ) {}

  async own(user: AuthenticatedUser) {
    const companyId = this.companyId(user);
    const [consentement, mois] = await Promise.all([this.cashFlow.activeConsent(companyId), this.cashFlow.months(companyId)]);
    return { partageDisponible: this.kora !== null, consentement, mois, moisManquants: missingMonths(mois, new Date()) };
  }

  /** Same boundary as the application itself: only the agent whose workload holds it. */
  async forApplication(user: AuthenticatedUser, dossierId: string) {
    const { entrepriseId } = await this.applications.get(user, dossierId);
    const mois = await this.cashFlow.months(entrepriseId);
    return { mois, moisManquants: missingMonths(mois, new Date()) };
  }

  async consent(user: AuthenticatedUser) {
    if (!this.kora) throw new ConflictException('Le partage avec Kora Finance n’est pas disponible. Utilisez la saisie manuelle.');
    await this.cashFlow.consent(this.companyId(user), user.sub, this.kora.source);
    return this.own(user);
  }

  async revoke(user: AuthenticatedUser) {
    if (!(await this.cashFlow.revoke(this.companyId(user), user.sub))) throw new ConflictException('Aucun partage actif');
    return this.own(user);
  }

  /** A failure keeps the previous months: they stay dated, so their age is visible. */
  async synchronise(user: AuthenticatedUser) {
    const companyId = this.companyId(user);
    const consent = await this.cashFlow.activeConsent(companyId);
    if (!consent || !this.kora || consent.source !== this.kora.source) throw new ConflictException('Aucun partage actif');
    const now = new Date();
    let answer: unknown;
    try {
      answer = await withTimeout(this.kora.monthlyReport(companyId, now));
    } catch {
      this.logger.warn('cash_flow_read outcome=UNAVAILABLE');
      throw new ServiceUnavailableException('Kora Finance ne répond pas. Vos données précédentes sont conservées.');
    }
    const report = parseReport(answer, companyId, now);
    if (!report) {
      this.logger.warn('cash_flow_read outcome=INVALID');
      throw new ServiceUnavailableException('Les données reçues sont incohérentes et n’ont pas été enregistrées.');
    }
    if (!(await this.cashFlow.storeShared(companyId, consent.id, user.sub, report))) throw new ConflictException('Le partage a été retiré');
    return this.own(user);
  }

  async enterManually(user: AuthenticatedUser, dto: ManualMonthDto) {
    const companyId = this.companyId(user);
    const { mois, soldeDebut, encaissements, decaissements, soldeFin } = dto;
    const month = checkMonth({ mois, soldeDebut, encaissements, decaissements, soldeFin, complet: true }, new Date());
    if (!month) throw new BadRequestException('Solde de début + encaissements − décaissements doit être égal au solde de fin, pour un mois déjà commencé');
    await this.cashFlow.storeManual(companyId, user.sub, month);
    return this.own(user);
  }

  private companyId(user: AuthenticatedUser): string {
    if (!user.entrepriseId) throw new ForbiddenException('Enterprise scope is required');
    return user.entrepriseId;
  }
}
