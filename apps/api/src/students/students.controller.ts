import { Body, Controller, Get, Headers, HttpCode, Post, Put } from '@nestjs/common';
import {
  studentDemoLoginSchema,
  studentGoogleLoginSchema,
  studentProfileSchema,
  type StudentDemoLoginInput,
  type StudentGoogleLoginInput,
  type StudentProfileInput,
} from '@pgos/shared';
import { Public } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { StudentsService } from './students.service';

/** Header the website sends with the student's session token (kept in an httpOnly cookie there). */
export const STUDENT_TOKEN_HEADER = 'x-student-token';

/** Student accounts for the customer website. No owner login; the student token is its own. */
@Controller('public/students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Public()
  @Get('options')
  options() {
    return this.students.options();
  }

  @Public()
  @Post('google')
  @HttpCode(200)
  google(@Body(new ZodPipe(studentGoogleLoginSchema)) body: StudentGoogleLoginInput) {
    return this.students.loginWithGoogle(body);
  }

  @Public()
  @Post('demo')
  @HttpCode(200)
  demo(@Body(new ZodPipe(studentDemoLoginSchema)) body: StudentDemoLoginInput) {
    return this.students.loginDemo(body);
  }

  @Public()
  @Get('me')
  me(@Headers(STUDENT_TOKEN_HEADER) token?: string) {
    return this.students.me(token);
  }

  @Public()
  @Put('me')
  update(@Headers(STUDENT_TOKEN_HEADER) token: string | undefined, @Body(new ZodPipe(studentProfileSchema)) body: StudentProfileInput) {
    return this.students.updateProfile(token, body);
  }

  @Public()
  @Get('me/enquiries')
  enquiries(@Headers(STUDENT_TOKEN_HEADER) token?: string) {
    return this.students.enquiries(token);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Headers(STUDENT_TOKEN_HEADER) token?: string) {
    return this.students.logout(token);
  }
}
