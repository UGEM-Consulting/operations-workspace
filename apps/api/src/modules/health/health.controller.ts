import { Public } from '../auth/policy';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
class HealthResponse {
  @ApiProperty({ example: 'ok' }) status!: string;
  @ApiProperty({ example: 'operations-api' }) service!: string;
  @ApiProperty({ example: 'connected' }) database!: string;
  @ApiProperty({ example: 'bb70a75', required: false, description: 'Short id of the deployed commit, when the host names it' }) commit?: string;
}

/**
 * The short id of the commit Render deployed (its built-in RENDER_GIT_COMMIT), so the after-deploy check
 * (.github/workflows/after-deploy.yml) can tell the new version is live. Only 7 hex characters of a commit id in a public
 * repository: nothing secret. Anything else (unset, not a commit id) is left out.
 */
export function deployedCommit(value = process.env.RENDER_GIT_COMMIT) {
  return value && /^[0-9a-f]{7,40}$/i.test(value) ? value.slice(0, 7).toLowerCase() : undefined;
}
@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly database: DataSource) {}
  @Get()
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ description: 'Database is unavailable' })
  async check(): Promise<HealthResponse> {
    try { await this.database.query('SELECT 1'); }
    catch { throw new ServiceUnavailableException('Database unavailable'); }
    const commit = deployedCommit();
    return { status: 'ok', service: 'operations-api', database: 'connected', ...(commit ? { commit } : {}) };
  }
}
