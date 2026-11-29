import {sqliteTable,text,integer,real} from 'drizzle-orm/sqlite-core';
export const readings=sqliteTable('readings',{id:text('id').primaryKey(),time:text('time').notNull(),temperature:real('temperature').notNull(),humidity:real('humidity').notNull(),box:text('box').notNull(),movement:text('movement').notNull(),source:text('source').notNull()});
export const settings=sqliteTable('settings',{id:integer('id').primaryKey(),json:text('json').notNull()});
export const events=sqliteTable('events',{id:text('id').primaryKey(),time:text('time').notNull(),kind:text('kind').notNull(),message:text('message').notNull(),source:text('source').notNull(),delivery:text('delivery').notNull()});
