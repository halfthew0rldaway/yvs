const { PrismaClient } = require("@prisma/client");
const normalizeModelData = require("../utils/normalizeModelData");

const basePrisma = new PrismaClient();

const prisma = basePrisma.$extends({
    query: {
        $allModels: {
            async create({ model, args, query }) {
                if (args.data) args.data = normalizeModelData(model, args.data);
                return query(args);
            },
            async createMany({ model, args, query }) {
                if (args.data) args.data = normalizeModelData(model, args.data);
                return query(args);
            },
            async update({ model, args, query }) {
                if (args.data) args.data = normalizeModelData(model, args.data);
                return query(args);
            },
            async updateMany({ model, args, query }) {
                if (args.data) args.data = normalizeModelData(model, args.data);
                return query(args);
            },
            async upsert({ model, args, query }) {
                if (args.create) args.create = normalizeModelData(model, args.create);
                if (args.update) args.update = normalizeModelData(model, args.update);
                return query(args);
            }
        }
    }
});

module.exports = prisma;
