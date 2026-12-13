import { Global, Module } from '@nestjs/common';
import { GOOGLE_VERIFIER, GoogleIdTokenVerifier } from './google-verifier';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

/** Global so the public enquiry endpoints can link a signed-in student. */
@Global()
@Module({
  controllers: [StudentsController],
  providers: [StudentsService, { provide: GOOGLE_VERIFIER, useClass: GoogleIdTokenVerifier }],
  exports: [StudentsService],
})
export class StudentsModule {}
