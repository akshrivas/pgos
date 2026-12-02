import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/auth.context';
import { privacyPage, termsPage } from './legal.page';

/** Public Terms of Service and Privacy Policy pages (outside /v1, no login). */
@Controller()
export class LegalController {
  @Public()
  @Get('terms')
  terms(@Res() res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).type('html').send(termsPage());
  }

  @Public()
  @Get('privacy')
  privacy(@Res() res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).type('html').send(privacyPage());
  }
}
