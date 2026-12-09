.DEFAULT_GOAL := dev

ifeq ($(OS),Windows_NT)
NPM := npm.cmd
else
NPM := npm
endif

.PHONY: install dev build start lint typecheck test check

install:
	$(NPM) ci

dev:
	$(NPM) run dev

build:
	$(NPM) run build

start:
	$(NPM) run start

lint:
	$(NPM) run lint

typecheck:
	$(NPM) run typecheck

test:
	$(NPM) test

check: lint typecheck test
