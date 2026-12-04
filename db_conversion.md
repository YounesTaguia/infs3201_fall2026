# Database conversion — Assignment 4, Part 2

## LLM system
ChatGPT (OpenAI, GPT-6), used on November 13, 2026 to review and adapt the Assignment 4 project.

## Prompts from this conversation

1. "bro this is assignment 4 I want for you to do it for me, like here's my friend's file for the assignment just change the student id to 60105831 and my name is younes taguia, I think he's saying connect to mongodb you already know my email and password I gave it to you just change everything and give me the mongo db link like this so I can link it in the chat when I want to submit"
2. "ok so do that"

Context for the second prompt: complete the MongoDB-backed application, verify it, and prepare GitHub and ZIP submission requirements using the provided Assignment 4 specification and reference project.

## Conversion approach

`db_transform.js` was included in the provided reference project and reviewed in this ChatGPT session. It converts the old `customerId`, `serviceId`, and `orderId` identifiers to MongoDB-generated `_id` values, including customer and service references stored in orders. The application uses `ObjectId` values in persistence queries. This one-time migration must be run only after backing up the Assignment 3 database.

This document records prompts actually supplied in this conversation, not prompts from another student's LLM session.
