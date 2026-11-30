import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { CurrentUser, RequirePermissions } from '../rbac/rbac.constants';
import {
  CreateBossDto,
  CreateLessonDto,
  CreateLoreChapterDto,
  CreatePrerequisiteDto,
  CreateShopItemDto,
  CreateThemeDto,
  UpdateBossDto,
  UpdateLessonDto,
  UpdateLoreChapterDto,
  UpdateShopItemDto,
  UpdateThemeDto
} from './content.admin.dto';
import { ContentAdminService } from './content.admin.service';

const uuid = new ParseUUIDPipe();

/**
 * CRUD d'administration des contenus (spéc. §4.12, §7 « Admin »).
 * Permissions : `content:write` (thèmes, cours, lore, prérequis, boss),
 * `economy:adjust` (boutique), `user:role` (rôles), `challenge:write` (liste
 * des défis de l'éditeur).
 */
@Controller('admin')
export class ContentAdminController {
  constructor(private readonly content: ContentAdminService) {}

  // Défis -------------------------------------------------------------------

  @RequirePermissions('challenge:write')
  @Get('challenges')
  challenges() {
    return this.content.listChallenges();
  }

  @RequirePermissions('content:write')
  @Get('challenges/:challengeId/prerequisites')
  prerequisites(@Param('challengeId', uuid) challengeId: string) {
    return this.content.listPrerequisites(challengeId);
  }

  @RequirePermissions('content:write')
  @Post('challenges/:challengeId/prerequisites')
  @HttpCode(201)
  addPrerequisite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('challengeId', uuid) challengeId: string,
    @Body() dto: CreatePrerequisiteDto
  ) {
    return this.content.addPrerequisite(user.id, challengeId, dto);
  }

  @RequirePermissions('content:write')
  @Delete('prerequisites/:prerequisiteId')
  @HttpCode(204)
  async removePrerequisite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('prerequisiteId', uuid) id: string
  ): Promise<void> {
    await this.content.removePrerequisite(user.id, id);
  }

  // Thématiques ---------------------------------------------------------------

  @RequirePermissions('content:write')
  @Get('themes')
  themes() {
    return this.content.listThemes();
  }

  @RequirePermissions('content:write')
  @Post('themes')
  @HttpCode(201)
  createTheme(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateThemeDto) {
    return this.content.createTheme(user.id, dto);
  }

  @RequirePermissions('content:write')
  @Patch('themes/:themeId')
  updateTheme(
    @CurrentUser() user: AuthenticatedUser,
    @Param('themeId', uuid) id: string,
    @Body() dto: UpdateThemeDto
  ) {
    return this.content.updateTheme(user.id, id, dto);
  }

  @RequirePermissions('content:write')
  @Delete('themes/:themeId')
  @HttpCode(204)
  async deleteTheme(
    @CurrentUser() user: AuthenticatedUser,
    @Param('themeId', uuid) id: string
  ): Promise<void> {
    await this.content.deleteTheme(user.id, id);
  }

  // Cours ---------------------------------------------------------------------

  @RequirePermissions('content:write')
  @Get('lessons')
  lessons() {
    return this.content.listLessons();
  }

  @RequirePermissions('content:write')
  @Get('lessons/:lessonId')
  lesson(@Param('lessonId', uuid) id: string) {
    return this.content.getLesson(id);
  }

  @RequirePermissions('content:write')
  @Post('lessons')
  @HttpCode(201)
  createLesson(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLessonDto) {
    return this.content.createLesson(user.id, dto);
  }

  @RequirePermissions('content:write')
  @Patch('lessons/:lessonId')
  updateLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lessonId', uuid) id: string,
    @Body() dto: UpdateLessonDto
  ) {
    return this.content.updateLesson(user.id, id, dto);
  }

  @RequirePermissions('content:write')
  @Delete('lessons/:lessonId')
  archiveLesson(@CurrentUser() user: AuthenticatedUser, @Param('lessonId', uuid) id: string) {
    return this.content.archiveLesson(user.id, id);
  }

  // Lore ----------------------------------------------------------------------

  @RequirePermissions('content:write')
  @Get('lore/chapters')
  loreChapters() {
    return this.content.listLoreChapters();
  }

  @RequirePermissions('content:write')
  @Post('lore/chapters')
  @HttpCode(201)
  createLoreChapter(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLoreChapterDto) {
    return this.content.createLoreChapter(user.id, dto);
  }

  @RequirePermissions('content:write')
  @Patch('lore/chapters/:chapterId')
  updateLoreChapter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('chapterId', uuid) id: string,
    @Body() dto: UpdateLoreChapterDto
  ) {
    return this.content.updateLoreChapter(user.id, id, dto);
  }

  @RequirePermissions('content:write')
  @Delete('lore/chapters/:chapterId')
  @HttpCode(204)
  async deleteLoreChapter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('chapterId', uuid) id: string
  ): Promise<void> {
    await this.content.deleteLoreChapter(user.id, id);
  }

  // Boss ----------------------------------------------------------------------

  @RequirePermissions('content:write')
  @Get('bosses')
  bosses() {
    return this.content.listBosses();
  }

  @RequirePermissions('content:write')
  @Post('bosses')
  @HttpCode(201)
  createBoss(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBossDto) {
    return this.content.createBoss(user.id, dto);
  }

  @RequirePermissions('content:write')
  @Patch('bosses/:bossId')
  updateBoss(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bossId', uuid) id: string,
    @Body() dto: UpdateBossDto
  ) {
    return this.content.updateBoss(user.id, id, dto);
  }

  @RequirePermissions('content:write')
  @Delete('bosses/:bossId')
  @HttpCode(204)
  async deleteBoss(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bossId', uuid) id: string
  ): Promise<void> {
    await this.content.deleteBoss(user.id, id);
  }

  // Boutique ------------------------------------------------------------------

  @RequirePermissions('economy:adjust')
  @Get('shop/items')
  shopItems() {
    return this.content.listShopItems();
  }

  @RequirePermissions('economy:adjust')
  @Post('shop/items')
  @HttpCode(201)
  createShopItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateShopItemDto) {
    return this.content.createShopItem(user.id, dto);
  }

  @RequirePermissions('economy:adjust')
  @Patch('shop/items/:itemId')
  updateShopItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', uuid) id: string,
    @Body() dto: UpdateShopItemDto
  ) {
    return this.content.updateShopItem(user.id, id, dto);
  }

  @RequirePermissions('economy:adjust')
  @Delete('shop/items/:itemId')
  deactivateShopItem(@CurrentUser() user: AuthenticatedUser, @Param('itemId', uuid) id: string) {
    return this.content.deactivateShopItem(user.id, id);
  }

  // Rôles ---------------------------------------------------------------------

  @RequirePermissions('user:role')
  @Get('roles')
  roles() {
    return this.content.listRoles();
  }
}
