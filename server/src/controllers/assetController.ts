import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware';
import { assertValidObjectId } from '../validators/businessValidator';
import { getAuthorizedAssetBinary } from '../services/assetService';

export async function getAsset(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.actor) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in.',
      });
    }
    const assetId = assertValidObjectId(req.params.id, 'asset ID');
    const asset = await getAuthorizedAssetBinary(req.actor, assetId);

    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.byteLength));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(asset.data);
  } catch (err) {
    return next(err);
  }
}
